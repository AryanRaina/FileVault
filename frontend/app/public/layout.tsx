import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Public Files - File Vault",
  description: "Access shared files and folders",
};

export default function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
