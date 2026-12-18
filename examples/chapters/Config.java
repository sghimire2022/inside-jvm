public class Config {
    static final int LIMIT = 5;
    static int max = 10;
    static String name = "jvm";

    static {
        System.out.println("Config initialised");
    }

    public static void main(String[] args) {
        System.out.println(name + " " + max + " " + LIMIT);
    }
}
