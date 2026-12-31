/** 维护者功能仅 PC 端开放：小屏显示提示，编辑与危险操作在 <1024px 不展示 */
export function DesktopOnlyGate({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="rounded-2xl border border-line bg-white px-5 py-10 text-center lg:hidden">
        <p className="text-sm font-medium">请在电脑上操作</p>
        <p className="mt-1.5 text-xs leading-5 text-muted">
          设置与题目纠错涉及数据清理和题库写回，仅支持宽度 ≥ 1024px 的电脑端。
        </p>
      </div>
      <div className="hidden lg:block">{children}</div>
    </>
  );
}
