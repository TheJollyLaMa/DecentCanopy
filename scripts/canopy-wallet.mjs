// The header may republish an equal wallet object (e.g. after a purchase refresh), so signed
// flows compare the account and chain rather than object identity.
export const sameWallet = (live, current) => !!live?.address && !!current?.address &&
  live.address.toLowerCase() === current.address.toLowerCase() && live.chainId === current.chainId;
