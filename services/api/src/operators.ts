/** An operator of Studio's, as its answers name them (the contract's Operator). */
export const operatorOf = (id: string, name: string | null) => ({
  user_id: id,
  ...(name === null ? {} : { display_name: name }),
});
