import { useEffect, useState, useRef } from 'react';

export function usePullToRefresh(onRefresh: () => Promise<any>) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPulling, setIsPulling] = useState(false);

  const startY = useRef(0);
  const startX = useRef(0);
  const isPullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current || window.scrollY > 0) return;

      const touch = e.touches[0];
      startY.current = touch.screenY;
      startX.current = touch.screenX;
      isPullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isRefreshingRef.current || window.scrollY > 0) return;

      const touch = e.touches[0];
      const yDiff = touch.screenY - startY.current;
      const xDiff = touch.screenX - startX.current;

      if (yDiff > 8 && Math.abs(yDiff) > Math.abs(xDiff)) {
        if (e.cancelable) {
          e.preventDefault();
        }

        isPullingRef.current = true;
        setIsPulling(true);

        // Smooth rubber-band resistance up to 84px
        const distance = Math.min(84, (yDiff - 8) * 0.42);
        pullDistanceRef.current = distance;
        setPullDistance(distance);
      }
    };

    const handleTouchEnd = async () => {
      if (isRefreshingRef.current || !isPullingRef.current) return;
      isPullingRef.current = false;

      if (pullDistanceRef.current >= 50) {
        isRefreshingRef.current = true;
        setIsRefreshing(true);
        setPullDistance(52);
        pullDistanceRef.current = 52;
        try {
          await onRefreshRef.current();
        } catch (err) {
          console.error('Refresh error:', err);
        } finally {
          isRefreshingRef.current = false;
          setIsRefreshing(false);
          setIsPulling(false);
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
      } else {
        setIsPulling(false);
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  return { pullDistance, isRefreshing, isPulling };
}
