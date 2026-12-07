export const state = { user: null, settings: {} };

// roles undefined = any signed-in user; [] = Admin only; Admin always passes
export function can(roles) {
  if (!state.user) return false;
  if (roles === undefined) return true;
  return state.user.role === 'Admin' || roles.includes(state.user.role);
}
