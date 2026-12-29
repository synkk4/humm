<script lang="ts">
  function ridge(level: number) {
    let points = "0,110";
    for (let x = 0; x <= 480; x += 2) {
      const y =
        Math.round(
          (55 +
            level * 14 +
            Math.sin(x / 38 + level) * 8 +
            Math.sin(x / 13 + level) * 4 +
            Math.sin(x * 17) * 2 -
            16 * Math.cos(x / 82 + 1)) /
            2,
        ) * 2;
      points += " " + x + "," + y + " " + (x + 2) + "," + y;
    }
    return points + " 482,110";
  }
</script>

<div class="sky" aria-hidden="true">
  <svg viewBox="0 0 480 110" preserveAspectRatio="none">
    {#each Array(88) as _, i}
      <path
        d="M0 0h1v1h-1z"
        transform={"translate(" +
          ((i * 113) % 478) +
          " " +
          ((i * i * 7) % 76) +
          ")"}
        fill="#fae7ff"
        opacity={0.28 + (i % 5) * 0.14}
      />
    {/each}
    {#each ["#795497", "#553975", "#372454", "#211633"] as color, i}
      <polygon points={ridge(i)} fill={color} />
    {/each}
    {#each Array(90) as _, i}
      <path
        d="M0 0l-3 7h1l-3 5h2l-4 6h6v4h2v-4h6l-4-6h2l-3-5h1z"
        transform={"translate(" +
          i * 5.5 +
          " " +
          (86 + Math.sin(i / 8) * 7 + ((i * 13) % 11)) +
          ") scale(" +
          (0.6 + (i % 7) / 10) +
          ")"}
        fill="#1b112c"
      />
    {/each}
    <rect y="106" width="480" height="4" fill="#1b112c" />
  </svg>
  <img src="/cloud.svg" alt="" />
  <span>✦</span><span>✧</span><span>✦</span>
</div>

<style>
  .sky,
  .sky svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .sky {
    background: linear-gradient(#25184a, #704593 47%, #ffacaa 82%);
    mask-image: linear-gradient(90deg, transparent 14%, black 72%);
    pointer-events: none;
  }
  img {
    position: absolute;
    width: clamp(66px, 12%, 126px);
    right: 14%;
    top: 20%;
    filter: drop-shadow(0 0 18px #eab3ff47);
  }
  span {
    position: absolute;
    color: #ffe8b3;
    right: 9%;
    top: 30%;
    font-size: 22px;
  }
  span:nth-last-child(2) {
    right: 31%;
    top: 46%;
    font-size: 17px;
  }
  span:last-child {
    right: 28%;
    top: 13%;
    font-size: 13px;
  }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-motion="true"]) img {
      animation: drift 5s ease-in-out infinite;
    }
  }
  @keyframes drift {
    50% {
      transform: translateY(7px);
    }
  }
</style>
