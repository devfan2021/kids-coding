import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "编程考级真题练习",
  description: "少儿编程等级考试真题练习：按主办方、科目、等级刷真题",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
