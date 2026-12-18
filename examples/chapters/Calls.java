interface Named {
    String name();
}

abstract class Animal implements Named {
    public String name() { return "animal"; }
    abstract String speak();
}

class Dog extends Animal {
    String speak() { return "Woof"; }
}

class Cat extends Animal {
    public String name() { return "cat"; }
    String speak() { return "Meow"; }
}

public class Calls {
    static Animal adopt(boolean likesCats) {
        return likesCats ? new Cat() : new Dog();
    }

    public static void main(String[] args) {
        Animal a = adopt(true);
        String s = a.speak();
        Named n = a;
        String who = n.name();
        System.out.println(who + " says " + s);
    }
}
