public class Point {
    private final int x;
    private final int y;

    public Point(int x, int y) {
        this.x = x;
        this.y = y;
    }

    public int distanceSquared() {
        return x * x + y * y;
    }

    public static void main(String[] args) {
        Point p = new Point(3, 4);
        System.out.println(p.distanceSquared());
    }
}
