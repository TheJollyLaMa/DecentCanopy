'use strict';

/*
 * Runs the Node relay handler (`relay.handle(req, res)`) for a Fetch API Request, so the Cloudflare
 * Worker and the Render server share one copy of every route. Only the request/response surface the
 * handlers use is emulated: method, url, headers, socket.remoteAddress, body events, writeHead and end.
 */

const NULL_BODY = new Set([101, 103, 204, 205, 304]);

function nodeRequest(request, ip) {
  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers);
  // The edge sets cf-connecting-ip; a client-supplied X-Forwarded-For must not pick the rate-limit key.
  delete headers['x-forwarded-for'];
  const listeners = {};
  let started = false, destroyed = false, reader = null;
  async function pump() {
    try {
      reader = request.body ? request.body.getReader() : null;
      while (reader && !destroyed) {
        const { done, value } = await reader.read();
        if (done) break;
        listeners.data?.(value);
      }
      listeners.end?.();
    } catch (error) {
      listeners.error?.(error);
    }
  }
  return {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: ip },
    on(event, listener) {
      listeners[event] = listener;
      if (!started) {
        started = true;
        queueMicrotask(pump);
      }
      return this;
    },
    destroy() {
      destroyed = true;
      reader?.cancel().catch(() => {});
    },
  };
}

function fetchHandler(relay) {
  return async function handleFetch(request) {
    const ip = request.headers.get('cf-connecting-ip') || '';
    let status = 500, headers = {}, body = '';
    await relay.handle(nodeRequest(request, ip), {
      writeHead(code, values) { status = code; headers = values || {}; },
      end(value) { body = value || ''; },
    });
    return new Response(NULL_BODY.has(status) || body === '' ? null : body, { status, headers });
  };
}

module.exports = { fetchHandler, nodeRequest };
