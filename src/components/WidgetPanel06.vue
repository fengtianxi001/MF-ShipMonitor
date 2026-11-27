<template>
  <LayoutPanel>
    <div class="wrap">
      <div ref="container" class="item-list">
        <div
          v-for="{ name, status, angle, time } in list"
          :key="time"
          class="item"
          :class="{ error: status === 0 }"
        >
          <div class="item-circle"></div>
          <div class="item-name">{{ name }}</div>
          <div class="item-angle">{{ angle }}</div>
          <div class="item-type">{{ status ? '正常' : '异常' }}</div>
          <div class="item-time">{{ time }}</div>
        </div>
      </div>
    </div>
  </LayoutPanel>
</template>
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { LayoutPanel } from '@/layout'

const list = ref<any[]>([
  { name: '向北偏航', angle: '2.4度', status: 1, time: '刚刚' },
  { name: '向西偏航', angle: '7.1度', status: 0, time: '2分钟前' },
  { name: '向东北偏航', angle: '1.8度', status: 1, time: '5分钟前' },
  { name: '向西南偏航', angle: '5.6度', status: 0, time: '8分钟前' },
  { name: '向东偏航', angle: '1.2度', status: 1, time: '12分钟前' },
  { name: '向南偏航', angle: '3.1度', status: 1, time: '16分钟前' },
  { name: '向西北偏航', angle: '6.8度', status: 0, time: '20分钟前' },
  { name: '向东南偏航', angle: '2.0度', status: 1, time: '25分钟前' },
])

const container = ref()

let timer: any
onMounted(() => {
  if (timer) window.clearInterval(timer)
  timer = setInterval(() => {
    container.value.classList.add('scroll')
    setTimeout(() => {
      if (!timer) return void 0
      container.value.classList.remove('scroll')
      list.value.push(list.value.shift())
    }, 2000)
  }, 3000)
})
onUnmounted(() => window.clearInterval(timer))
</script>

<style lang="scss" scoped>
@keyframes row-out {
  from {
    top: 0;
  }
  to {
    top: -36px;
  }
}
.wrap {
  height: 100%;
  overflow: hidden;
}
.item-list {
  display: flex;
  flex-direction: column;
  grid-gap: 8px;
  height: 670px;

  // overflow: hidden;
  &.scroll {
    position: relative;
    animation: row-out 1s linear forwards;
    .row:first-child {
      opacity: 0;
      transition: opacity 1s;
    }
  }
  .item {
    position: relative;
    display: flex;
    align-items: center;
    padding: 5px;
    font-size: 16px;
    background: linear-gradient(90deg, #74fabd22, transparent);
    &.error {
      background: linear-gradient(90deg, #e38d7022, transparent);
      .item-circle {
        background-color: #e38d70;
      }
    }
    .item-circle {
      position: absolute;
      left: 10px;
      width: 5px;
      height: 10px;
      background-color: #74fabd;
    }
    .item-name {
      width: 30%;
      padding-left: 15px;
    }
    .item-angle {
      width: 20%;
    }
    .item-type {
      width: 10%;
    }
    .item-time {
      width: 40%;
      text-align: end;
    }
  }
}
</style>
