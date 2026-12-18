import type { Metadata } from "next";
import Nav from "../components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Inside the JVM: see how Java really runs",
  description: "An interactive course and sandbox for the Java Virtual Machine: step through real bytecode and break a simulated heap.",
  other: {
    "claude:search":
      "An interactive explainer site about the Java Virtual Machine. Visitors step through real Java bytecode with an isometric view of frames, local variables and the operand stack, and play with a simulated generational heap and garbage collector. Warm cream isometric illustrations, like an explorable explanation or interactive course.",
  },
};

export const viewport = { themeColor: "#f4ebe0" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Nav />
        <main>{children}</main>
        <footer className="footer">
          <div className="wrap">
            Inside the JVM · an interactive course. Bytecode examples are compiled with the real javac; the heap sandbox is a
            simplified model of HotSpot&apos;s generational collectors.
          </div>
        </footer>
      </body>
    </html>
  );
}
