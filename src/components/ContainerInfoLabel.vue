<template>
  <div class="container-info-label">
    <div class="title">集装箱 {{ data.id }}</div>
    <div>货物类型：{{ data.cargoType }}</div>
    <div>货物名称：{{ data.cargoName }}</div>
    <div>起运港：{{ data.origin }}</div>
    <div>目的港：{{ data.destination }}</div>
    <div>货物重量：{{ data.weight }} 吨</div>
    <div>箱内温度：{{ data.temperature }}℃　湿度：{{ data.humidity }}%</div>
    <div>箱门：{{ data.doorStatus }}　震动：{{ data.vibration }}</div>
    <div>运输状态：{{ data.status }}</div>
    <div>
      风险等级：<span>{{ data.riskLevel }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
interface ContainerInfo {
  id: string;
  cargoType: string;
  cargoName: string;
  origin: string;
  destination: string;
  weight: string;
  temperature: string;
  humidity: string;
  doorStatus: string;
  vibration: string;
  status: string;
  riskLevel: string;
}

defineProps<{ data: ContainerInfo }>();
</script>

<style lang="scss" scoped>
.container-info-label {
  min-width: 210px;
  padding: 10px 12px;
  color: #dffcff;
  background-color: #00000099;
  /* border: 1px solid #66efff; */
  /* border-radius: 4px; */
  /* box-shadow: 0 0 12px #30d9ff66; */
  font: 13px;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  line-height: 1.5;
}

.title {
  margin-bottom: 5px;
  color: #74f7fd;
  font-weight: bold;
  border-bottom: 1px solid #ffffff33;
}

span {
  color: #74fabd;
}
</style>
