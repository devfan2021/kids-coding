/**
 * 一期无登录，固定本机用户；二期接 Auth.js 时只替换这里。
 */
export const CURRENT_USER = {
  id: "local",
  nickname: "本机用户",
} as const;

/** 服务端取当前用户 id 的唯一入口；二期接入登录态后只改这里 */
export function getCurrentUserId(): string {
  return CURRENT_USER.id;
}
