<template>
  <LayoutPanel>
    <div class="container">
      <div
        v-for="(item, index) in source"
        :key="index"
        :class="{ active: current === index, item: true }"
      >
        <div class="item-label">{{ item.label }}</div>
        <div class="item-value">
          <span class="item-value-text">{{ item.value }}</span>
          <span class="item-value-unit">{{ item.unit }}</span>
        </div>
        <div v-if="item.progress !== undefined" class="progress">
          <span :style="{ width: `${item.progress}%` }"></span>
        </div>
        <i :class="item.icon" class="item-icon"></i>
      </div>
    </div>
  </LayoutPanel>
</template>
<script setup lang="ts">
import { LayoutPanel } from "@/layout";
import { onUnmounted } from "vue";
import { ref } from "vue";

const current = ref(0);

const timer = window.setInterval(() => {
  if (current.value < source.length - 1) {
    current.value++;
  } else {
    current.value = 0;
  }
}, 1500);
onUnmounted(() => window.clearInterval(timer));

const source = [
  {
    label: "船舶状态",
    value: "航行中",
    icon: "fa-solid fa-code",
  },
  {
    label: "船名",
    value: "东方复兴号",
    icon: "fa-solid fa-fingerprint",
  },
  {
    label: "当前航速",
    value: "22.4",
    unit: "节",
    icon: "fa-solid fa-gauge-simple-high",
  },
  {
    label: "航行航线",
    value: "鹿特丹 → 汉堡",
    icon: "fa-solid fa-route",
  },
  {
    label: "集装箱总数",
    value: "428",
    unit: "TEU",
    icon: "fa-solid fa-boxes-stacked",
  },
  {
    label: "已装载",
    value: "386",
    unit: "TEU",
    progress: 90,
    icon: "fa-solid fa-box-open",
  },
  {
    label: "冷藏箱",
    value: "64",
    unit: "TEU",
    icon: "fa-solid fa-snowflake",
  },
  {
    label: "异常箱",
    value: "03",
    unit: "个",
    icon: "fa-solid fa-triangle-exclamation",
  },
  {
    label: "装载率",
    value: "90.2",
    unit: "%",
    progress: 90.2,
    icon: "fa-solid fa-chart-pie",
  },
];
</script>

<style lang="scss" scoped>
$emphasize-color: #74f7fd;
.container {
  box-sizing: border-box;
  display: grid;
  grid-template-rows: repeat(3, 1fr);
  grid-template-columns: repeat(3, 1fr);
  grid-gap: 10px;
  height: 100%;
  padding-top: 10px;

  .item {
    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    height: 100%;
    padding: 12px;
    overflow: hidden;
    background-color: rgba(93, 101, 122, 20%);

    .item-label {
      font-size: 13px;
      color: #999;
      text-align: right;
      transition: all 0.3s ease-in-out;
    }
    .item-value {
      margin-top: 6px;
      font-size: 14px;
      color: #fff;
      text-align: right;
      transition: all 0.3s ease-in-out;
      .item-value-text {
        font-size: 18px;
        font-weight: bold;
      }
      .item-value-unit {
        font-size: 13px;
      }
    }
    .progress {
      width: 80%;
      height: 3px;
      margin-top: 8px;
      overflow: hidden;
      background-color: #ffffff18;
      span {
        display: block;
        height: 100%;
        background: linear-gradient(90deg, #55d8ff, #74fabd);
      }
    }
    .item-icon {
      position: absolute;
      top: 10px;
      right: -10px;
      font-size: 70px;
      color: #ffffff12;
      transition: all 0.3s ease-in-out;
    }

    &.active {
      .item-icon {
        color: #74fab022;
      }
      .item-label,
      .item-value {
        color: $emphasize-color;
      }
    }
  }
}
</style>
