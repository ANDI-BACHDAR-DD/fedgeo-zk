import { concatBytes } from "./group";

const sha256 = async (bytes: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
// Leaves and inner nodes start with different bytes. Otherwise an inner node could be passed off as a leaf.
const LEAF = Uint8Array.of(0);
const NODE = Uint8Array.of(1);

export const leafHash = (salt: Uint8Array, ...parts: readonly Uint8Array[]) => sha256(concatBytes(LEAF, salt, ...parts));

/** All levels of the tree, leaves first. The number of leaves has to be a power of two. */
export async function treeOf(leaves: readonly Uint8Array[]): Promise<Uint8Array[][]> {
  if (leaves.length < 2 || (leaves.length & (leaves.length - 1)) !== 0) throw new Error("A tree needs a power of two of leaves");
  const levels = [[...leaves]];
  while (levels.at(-1)!.length > 1) {
    const below = levels.at(-1)!;
    levels.push(await Promise.all(Array.from({ length: below.length / 2 }, (_, i) => sha256(concatBytes(NODE, below[2 * i]!, below[2 * i + 1]!)))));
  }
  return levels;
}
export const rootOf = (levels: readonly Uint8Array[][]) => levels.at(-1)![0]!;
/** The neighbours on the way from a leaf up to the root. */
export const pathOf = (levels: readonly Uint8Array[][], index: number) => levels.slice(0, -1).map((level, h) => level[(index >> h) ^ 1]!);

export async function climbs(leaf: Uint8Array, index: number, path: readonly Uint8Array[], root: Uint8Array): Promise<boolean> {
  let at = leaf;
  for (const [h, beside] of path.entries()) at = await sha256((index >> h) & 1 ? concatBytes(NODE, beside, at) : concatBytes(NODE, at, beside));
  return index >> path.length === 0 && at.length === root.length && at.every((b, i) => b === root[i]);
}
export { sha256 };
