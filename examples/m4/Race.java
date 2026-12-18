import java.util.concurrent.atomic.AtomicInteger;
public class Race {
    static int plain = 0;
    static volatile int vol = 0;
    static final AtomicInteger atomic = new AtomicInteger();
    static int locked = 0;
    static synchronized void incLocked() { locked++; }

    static void run(String name, Runnable inc, java.util.function.IntSupplier get) throws Exception {
        Thread[] ts = new Thread[4];
        for (int i = 0; i < 4; i++) { ts[i] = new Thread(() -> { for (int j = 0; j < 1_000_000; j++) inc.run(); }); ts[i].start(); }
        for (Thread t : ts) t.join();
        System.out.printf("%-14s %,d%n", name, get.getAsInt());
    }
    public static void main(String[] a) throws Exception {
        System.out.println("4 threads x 1,000,000 increments, expected 4,000,000");
        run("plain int", () -> plain++, () -> plain);
        run("volatile int", () -> vol++, () -> vol);
        run("AtomicInteger", atomic::incrementAndGet, atomic::get);
        run("synchronized", Race::incLocked, () -> locked);
    }
}
