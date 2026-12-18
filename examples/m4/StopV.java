public class StopV {
    static volatile boolean running = true;            // try adding volatile
    public static void main(String[] a) throws Exception {
        Thread worker = new Thread(() -> {
            long n = 0;
            while (running) n++;
            System.out.println("worker saw running=false after " + n + " spins");
        });
        worker.start();
        Thread.sleep(500);
        running = false;
        System.out.println("main set running=false");
        worker.join(3000);
        System.out.println(worker.isAlive() ? "worker is STILL spinning after 3 s" : "worker stopped");
        System.exit(0);
    }
}
