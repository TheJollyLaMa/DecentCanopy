import { createBrowserIpfsUploader } from './vendor/busking/ipfs-upload.mjs';
import { prepareImage, verifyPublicPin } from './creator-project-art.mjs';

// DecentBusking's worker issues one 15-minute Pinata upload URL per wallet signature (20 per wallet per hour).
export const IMAGE_UPLOAD_SERVICE = 'https://decentbusking.onrender.com';
export const IMAGE_GATEWAY = 'https://gateway.pinata.cloud/ipfs/';
export const UPLOAD_STAGES = {
  prepare: '🪄 Preparing your image…',
  wallet: '✍️ Open your wallet and approve the free upload signature (no gas).',
  upload: '⬆️ Uploading to public IPFS…',
  verify: 'Checking the public GIF against your original…',
  done: '✅ Uploaded to public IPFS. It’s included when you sign & publish.',
};
const CID = /^(?:b[a-z2-7]{50,}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/;
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

export function walletSigner(ethereum, address) {
  return {
    async signMessage(message) {
      if (!ethereum?.request) throw new Error('Connect your wallet to upload this image.');
      const hex = '0x' + [...new TextEncoder().encode(message)].map(b => b.toString(16).padStart(2, '0')).join('');
      return ethereum.request({ method: 'personal_sign', params: [hex, address] });
    },
  };
}

export async function uploadPublicImage(blob, {
  address, signer, name = 'image', origin = globalThis.location?.origin, serviceUrl = IMAGE_UPLOAD_SERVICE,
  onStage = () => {}, fetchImpl = globalThis.fetch, createUploader = createBrowserIpfsUploader,
} = {}) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address || '') || !signer) throw new Error('Connect your wallet to upload this image.');
  const type = EXTENSIONS[blob.type] ? blob.type : 'image/webp';
  const file = new File([blob], `${name}.${EXTENSIONS[type]}`, { type });
  const staged = {
    async signMessage(message) {
      onStage('wallet');
      const signature = await signer.signMessage(message);
      onStage('upload');
      return signature;
    },
  };
  const uri = await createUploader({ provider: 'pinata', serviceUrl, signer: staged, address, origin, purpose: 'submission', fetchImpl })(file);
  const cid = String(uri || '').replace(/^ipfs:\/\//, '');
  if (!CID.test(cid)) throw new Error('The upload service did not return a valid IPFS CID.');
  if (type === 'image/gif') {
    onStage('verify');
    await verifyPublicPin(blob, cid, 'artwork', fetchImpl);
  }
  onStage('done');
  return IMAGE_GATEWAY + cid;
}

export async function prepareAndUpload(file, options = {}) {
  options.onStage?.('prepare');
  const blob = await prepareImage(file, { allowGif: options.allowGif, shape: options.shape });
  if (!blob) return null;
  return { blob, url: await uploadPublicImage(blob, options) };
}
