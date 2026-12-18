import java.lang.management.ManagementFactory;
public class Escape {
    record Point(int x, int y) {}
    static int distSq(int i) {
        Point p = new Point(i, i + 1);   // never leaves this method
        return p.x() * p.x() + p.y() * p.y();
    }
    public static void main(String[] a) {
        var mx = (com.sun.management.ThreadMXBean) ManagementFactory.getThreadMXBean();
        long s = 0;
        for (int i = 0; i < 1_000_000; i++) s += distSq(i);   // warm up
        long before = mx.getCurrentThreadAllocatedBytes();
        long t0 = System.nanoTime();
        for (int i = 0; i < 100_000_000; i++) s += distSq(i);
        long t1 = System.nanoTime();
        long bytes = mx.getCurrentThreadAllocatedBytes() - before;
        System.out.printf("100M calls: %d ms, %,d bytes allocated (%s)%n", (t1 - t0) / 1_000_000, bytes, s == 42 ? "" : "ok");
    }
}
