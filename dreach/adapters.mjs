// Mock receipts are synchronous and have no side effects outside the local transaction.
export function smsAdapter({ idempotency_key }, contact) {
  return {
    provider_id: `mock:${idempotency_key}`,
    status: 'delivered',
    simulated_reply: contact.mock_reply,
  };
}

export function voicemailAdapter({ idempotency_key }, contact) {
  return contact.mock_vm_failure
    ? { provider_id: `mock:${idempotency_key}`, status: 'failed', reason: 'Mock provider rejected the drop' }
    : { provider_id: `mock:${idempotency_key}`, status: 'completed' };
}

export function emailAdapter({ idempotency_key }) {
  return { provider_id:`mock:${idempotency_key}`, status:'simulated' };
}

export function replyHandler(contact, text) {
  if (/\b(stop|unsubscribe|opt[\s-]*out|end|quit|cancel)\b/i.test(text)) return 'OPT_OUT_RECORDED';
  if (contact.opt_out) return 'REPLY_WHILE_OPTED_OUT';
  if (contact.status === 'needs_human' || /\b(human|person|agent|call me)\b/i.test(text)) return 'HUMAN_HANDOFF';
  return 'REPLY_RECEIVED';
}
