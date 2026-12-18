public class Max {
    static int max(int a, int b) {
        if (a > b) {
            return a;
        }
        return b;
    }

    public static void main(String[] args) {
        int m = max(7, 12);
        System.out.println(m);
    }
}
