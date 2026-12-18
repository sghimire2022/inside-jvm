import java.util.concurrent.CountDownLatch;
public class VMem {
    public static void main(String[] a) throws Exception {
        int n = 100_000;
        CountDownLatch gate = new CountDownLatch(1);
        Runtime rt = Runtime.getRuntime();
        System.gc(); long before = rt.totalMemory() - rt.freeMemory();
        Thread[] ts = new Thread[n];
        for (int i = 0; i < n; i++) ts[i] = Thread.ofVirtual().start(() -> { try { gate.await(); } catch (InterruptedException e) {} });
        Thread.sleep(500); System.gc();
        long after = rt.totalMemory() - rt.freeMemory();
        System.out.printf("%,d parked virtual threads: %,d bytes of heap each%n", n, (after - before) / n);
        gate.countDown();
        for (Thread t : ts) t.join();
    }
}
