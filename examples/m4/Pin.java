public class Pin {
    static final Object lock = new Object();
    public static void main(String[] a) throws Exception {
        Thread t = Thread.ofVirtual().start(() -> {
            synchronized (lock) {
                try { Thread.sleep(100); } catch (InterruptedException e) {}
            }
        });
        t.join();
    }
}
