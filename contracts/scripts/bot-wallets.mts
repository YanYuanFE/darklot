import { HDNodeWallet } from "ethers";

const BOT_WALLET_PATH = "m/44'/60'/0'/0";
const BOT_WALLET_COUNT = 3;

function parsePrivateKeys(json: string): string[] {
  let keys: unknown;
  try {
    keys = JSON.parse(json);
  } catch {
    throw new Error("Bot wallet keys must be a JSON array.");
  }
  if (!Array.isArray(keys) || keys.length === 0 || keys.some((key) => typeof key !== "string" || !/^(0x)?[0-9a-f]{64}$/i.test(key))) {
    throw new Error("Bot wallet keys must contain hexadecimal private keys.");
  }
  const normalized = keys.map((key: string) => `0x${key.toLowerCase().replace(/^0x/, "")}`);
  if (new Set(normalized).size !== keys.length) throw new Error("Bot wallet keys must be unique.");
  return normalized;
}

export function botWalletKeys(privateKeys: string | undefined, mnemonic: string | undefined): string[] {
  if (privateKeys?.trim()) return parsePrivateKeys(privateKeys);

  const phrase = mnemonic?.trim().replace(/\s+/g, " ");
  if (!phrase) throw new Error("Set BOT_MNEMONIC, BOT_PRIVATE_KEYS, or a local BOT_KEYS file.");

  try {
    const branch = HDNodeWallet.fromPhrase(phrase, undefined, BOT_WALLET_PATH);
    return Array.from({ length: BOT_WALLET_COUNT }, (_, index) => branch.deriveChild(index).privateKey);
  } catch {
    // ethers errors can include the invalid input. Report only the setting name.
    throw new Error("BOT_MNEMONIC must be a valid English BIP-39 recovery phrase.");
  }
}
