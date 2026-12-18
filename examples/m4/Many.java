import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
public class Many {
    public static void main(String[] a) throws Exception {
        boolean virtual = a[0].equals("virtual");
        int n = Integer.parseInt(a[1]);
        long t0 = System.nanoTime();
        try (var ex = virtual ? Executors.newVirtualThreadPerTaskExecutor() : Executors.newThreadPerTaskExecutor(Thread.ofPlatform().factory())) {
            IntStream.range(0, n).forEach(i -> ex.submit(() -> { Thread.sleep(Duration.ofSeconds(1)); return i; }));
        }
        Runtime rt = Runtime.getRuntime();
        System.out.printf("%,d %s threads, each sleeping 1 s: %,d ms%n", n, virtual ? "virtual" : "platform", (System.nanoTime() - t0) / 1_000_000);
    }
}
