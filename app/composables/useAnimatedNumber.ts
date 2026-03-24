export function useAnimatedNumber(target: Ref<number> | number, duration = 1200) {
  const displayed = ref(0);
  let animationFrame: number | null = null;

  function animate() {
    if (animationFrame)
      cancelAnimationFrame(animationFrame);

    const targetVal = toValue(target);
    const startVal = displayed.value;
    const startTime = performance.now();

    function step(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - (1 - t) ** 3;
      displayed.value = Math.round(startVal + (targetVal - startVal) * eased);

      if (t < 1) {
        animationFrame = requestAnimationFrame(step);
      }
      else {
        displayed.value = targetVal;
      }
    }

    animationFrame = requestAnimationFrame(step);
  }

  watch(() => toValue(target), () => {
    animate();
  }, { immediate: true });

  onUnmounted(() => {
    if (animationFrame)
      cancelAnimationFrame(animationFrame);
  });

  return displayed;
}
