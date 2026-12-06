import "../globals.css";

export default function OfflineLayout({ children }: LayoutProps<"/~offline">) {
  return (
    <html lang="th" className="dark h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
