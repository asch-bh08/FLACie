package androidx.compose.ui.test;

import android.os.Handler;
import android.os.Looper;
import androidx.compose.runtime.snapshots.Snapshot;
import kotlin.coroutines.Continuation;
import kotlin.coroutines.CoroutineContext;

/**
 * Takes the place of the class of this name in Compose's test library (ui-test 1.7.3; the tests' own classes are found first). Theirs announces changed state on
 * whatever thread a piece of background work ended on, and a page with a shared cover throws at that: PhoneFitTest.everyWidth failed that way now and then
 * (23 Dec). On a phone the announcement is always made on the main thread, so it is here too. StateNewsOnMainTest fails if a newer library no longer uses it.
 */
final class ApplyingContinuationInterceptor$SendApplyContinuation<T> implements Continuation<T> {
    private final Continuation<T> continuation;

    public ApplyingContinuationInterceptor$SendApplyContinuation(Continuation<? super T> continuation) {
        @SuppressWarnings("unchecked") Continuation<T> c = (Continuation<T>) continuation;
        this.continuation = c;
    }

    @Override public CoroutineContext getContext() { return continuation.getContext(); }

    @Override public void resumeWith(Object result) {
        continuation.resumeWith(result);
        if (Looper.myLooper() == Looper.getMainLooper()) Snapshot.Companion.sendApplyNotifications();
        else new Handler(Looper.getMainLooper()).post(() -> Snapshot.Companion.sendApplyNotifications());
    }
}
