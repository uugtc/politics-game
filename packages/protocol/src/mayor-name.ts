export const mayorNameLimit = 8;
export function isMayorName(name: string) {
  return name.length <= mayorNameLimit && /^[\p{L}\p{N} 　・ー々]+$/u.test(name);
}
