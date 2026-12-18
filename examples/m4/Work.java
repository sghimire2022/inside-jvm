public class Work {
    static int square(int x) { return x * x; }
    static long sum(int n) { long s = 0; for (int i = 0; i < n; i++) s += square(i); return s; }
    public static void main(String[] a) {
        long t0 = System.nanoTime(), t = 0;
        for (int r = 0; r < 200_000; r++) t += sum(1_000);
        System.out.printf("%d ms (%d)%n", (System.nanoTime() - t0) / 1_000_000, t % 7);
    }
}
