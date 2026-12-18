public class Shapes {
    interface Shape { double area(); }
    record Circle(double r) implements Shape { public double area() { return 3.14159 * r * r; } }
    record Square(double s) implements Shape { public double area() { return s * s; } }
    static double total(Shape[] shapes) {
        double t = 0;
        for (Shape s : shapes) t += s.area();
        return t;
    }
    public static void main(String[] a) throws Exception {
        Shape[] circles = new Shape[1000];
        for (int i = 0; i < circles.length; i++) circles[i] = new Circle(i);
        double t = 0;
        for (int r = 0; r < 20_000; r++) t += total(circles);
        System.out.println("--- now a Square appears ---");
        Shape[] mixed = circles.clone();
        mixed[500] = new Square(2);
        for (int r = 0; r < 20_000; r++) t += total(mixed);
        System.out.println(t);
    }
}
