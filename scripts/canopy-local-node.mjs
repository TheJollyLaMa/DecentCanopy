export const pinnedKey = wallet => `decentcanopy:canopy-pinned:${wallet || 'guest'}`;
const deviceKey = 'decentcanopy:local-node-used';

export function rememberCanopyNode(storage) {
  try { storage.setItem(deviceKey,'1'); }
  catch (error) { console.warn('[Canopy pinner] Could not remember this Desktop:',error.message); }
}

// A local hint selects the first route; only a newly confirmed recursive pin counts as a save.
export function usesCanopyNode(storage, wallet) {
  return storage.getItem(deviceKey)==='1' || [wallet, 'guest'].some(w => {
    let record;
    try { record = JSON.parse(storage.getItem(pinnedKey(w)) || 'null'); }
    catch (error) { console.warn('[Canopy pinner] Local pin history unavailable:',error.message); return false; }
    return record?.ok > 0;
  });
}
