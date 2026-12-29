// 固定種子的亂數。同一個種子永遠產生同一份資料，所以每次開網站、每台電腦看到的數字都一樣。

export type Rng = () => number;

/** mulberry32：很短、夠均勻，給假資料用剛好。不能拿來做任何和安全有關的事。 */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 由名稱導出獨立的亂數序列：改了工單的產生方式，不會連帶改掉出貨資料。 */
export function forkRng(seed: number, name: string): Rng {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return createRng(h);
}

export const between = (rng: Rng, low: number, high: number): number => low + (high - low) * rng();
export const intBetween = (rng: Rng, low: number, high: number): number => Math.floor(between(rng, low, high + 1));
