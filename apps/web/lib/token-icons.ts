/**
 * Logos kept in the repo, by upper-case symbol. Used for the commonest assets and for tokens whose issuer publishes
 * no image in a stellar.toml, such as bridged fund tokens. Everything else resolves from the issuer through /api/icon.
 */
export const LOCAL_ICONS: Record<string, string> = {
  USDC: "/tokens/USDC.svg",
  XLM: "/tokens/XLM.svg",
  BTC: "/tokens/BTC.svg",
  ETH: "/tokens/ETH.svg",
  USDY: "/tokens/USDY.png",
  BENJI: "/tokens/BENJI.png",
  DEJAAA: "/tokens/DEJAAA.png",
  USPC: "/tokens/USPC.png",
  SAVUSD: "/tokens/SAVUSD.png",
};
