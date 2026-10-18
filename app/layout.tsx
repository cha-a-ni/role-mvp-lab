import type { Metadata } from "next";
import "./globals.css";
import "./jungle-comparison.css";
import "./jungle-growth.css";
import "./mvp-preference.css";
import "./match-collection.css";

export const metadata: Metadata = {
  title: "ROLE.GG LAB · 역할 수행 평가",
  description: "포지션별 기준으로 자기 역할을 가장 잘 수행한 선수를 찾습니다.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
