package com.nparticle.fx;

import java.util.ArrayList;
import java.util.List;

/** Effects that play out over several ticks (expanding rings, rising spirals...). */
public final class Anim {
    @FunctionalInterface
    public interface Step {
        /** Called once per tick with age 0, 1, 2 ... */
        void tick(int age);
    }

    private record Running(Step step, int length, int[] age) { }

    private static final List<Running> RUNNING = new ArrayList<>();
    private static final int MAX = 200;

    public static void play(int lengthTicks, Step step) {
        if (RUNNING.size() >= MAX) RUNNING.remove(0);
        RUNNING.add(new Running(step, lengthTicks, new int[]{0}));
    }

    public static void tick() {
        // copy: a step may start new animations
        List<Running> now = new ArrayList<>(RUNNING);
        for (Running r : now) {
            r.step().tick(r.age()[0]);
            if (++r.age()[0] >= r.length()) RUNNING.remove(r);
        }
    }

    public static void clear() {
        RUNNING.clear();
    }

    private Anim() { }
}
