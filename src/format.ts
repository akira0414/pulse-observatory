export const number = (v: number | string) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
    Number(v),
  );
