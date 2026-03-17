export const metadata = {
  title: "AI Stock Prediction Dashboard",
  description: "Local AI agent for market prediction",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
