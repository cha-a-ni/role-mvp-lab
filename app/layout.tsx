import type { Metadata } from "next";
import "./globals.css";
import "./jungle-comparison.css";
import "./jungle-growth.css";
import "./mvp-preference.css";
import "./match-collection.css";
import "./match-history.css";
import "./personal-model.css";
import "./account.css";
import {AccountProvider} from '../components/account-provider';

export const metadata: Metadata = {
  title: "ROLE.GG LAB · 전적과 나의 MVP",
  description: "최근 전적의 AI MVP를 확인하고 내 기준으로 정정하는 경기 분석 서비스.",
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
      <body className="antialiased"><AccountProvider>{children}</AccountProvider></body>
    </html>
  );
}
