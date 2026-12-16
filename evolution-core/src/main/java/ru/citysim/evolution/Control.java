package ru.citysim.evolution;

/** Управление ходом эволюции извне: пауза и остановка проверяются между оценками. */
public final class Control {
    private volatile boolean paused;
    private volatile boolean cancelled;
    private final Object lock = new Object();

    public void pause() {
        paused = true;
    }

    public void resume() {
        synchronized (lock) {
            paused = false;
            lock.notifyAll();
        }
    }

    public void cancel() {
        synchronized (lock) {
            cancelled = true;
            lock.notifyAll();
        }
    }

    public boolean isPaused() {
        return paused;
    }

    public boolean isCancelled() {
        return cancelled;
    }

    /** Блокирует поток, пока стоит пауза. Возвращает false, если эволюцию остановили. */
    public boolean awaitRunning() {
        synchronized (lock) {
            while (paused && !cancelled) {
                try {
                    lock.wait(500);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    cancelled = true;
                }
            }
        }
        return !cancelled;
    }
}
