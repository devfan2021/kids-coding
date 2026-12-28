/**
 * 一期无登录，固定本机用户；二期接 Auth.js 时只替换这里。
 */
export const CURRENT_USER = {
  id: "local",
  nickname: "本机用户",
} as const;
