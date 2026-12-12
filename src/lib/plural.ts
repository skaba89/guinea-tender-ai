/** "1 section", "3 sections"; give the plural when it is not just an "s". */
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;
