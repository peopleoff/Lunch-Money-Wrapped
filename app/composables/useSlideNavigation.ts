export function useSlideNavigation(totalSlides: Ref<number> | number) {
  const current = ref(0);
  const direction = ref<"left" | "right">("right");

  const total = computed(() => toValue(totalSlides));
  const progress = computed(() => total.value > 0 ? ((current.value + 1) / total.value) * 100 : 0);
  const isFirst = computed(() => current.value === 0);
  const isLast = computed(() => current.value === total.value - 1);

  function next() {
    if (current.value < total.value - 1) {
      direction.value = "right";
      current.value++;
    }
  }

  function prev() {
    if (current.value > 0) {
      direction.value = "left";
      current.value--;
    }
  }

  function goTo(index: number) {
    if (index >= 0 && index < total.value) {
      direction.value = index > current.value ? "right" : "left";
      current.value = index;
    }
  }

  // Keyboard navigation
  function onKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === " ") {
      e.preventDefault();
      next();
    }
    else if (e.key === "ArrowLeft") {
      e.preventDefault();
      prev();
    }
    else if (e.key === "Escape") {
      navigateTo("/");
    }
  }

  onMounted(() => {
    window.addEventListener("keydown", onKeydown);
  });

  onUnmounted(() => {
    window.removeEventListener("keydown", onKeydown);
  });

  // Swipe detection
  let touchStartX = 0;
  let touchStartY = 0;

  function onTouchStart(e: TouchEvent) {
    const touch = e.touches[0];
    if (!touch)
      return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }

  function onTouchEnd(e: TouchEvent) {
    const touch = e.changedTouches[0];
    if (!touch)
      return;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    // Only count horizontal swipes (more horizontal than vertical)
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
      if (dx < 0)
        next(); // Swipe left = next
      else prev(); // Swipe right = prev
    }
  }

  return {
    current,
    direction,
    total,
    progress,
    isFirst,
    isLast,
    next,
    prev,
    goTo,
    onTouchStart,
    onTouchEnd,
  };
}
