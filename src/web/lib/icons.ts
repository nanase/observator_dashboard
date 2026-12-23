// 使うアイコンだけを読み込む（Material Symbols の塗りつぶし・角丸）
import IThermostat from '~icons/material-symbols/thermostat-rounded';
import ISensors from '~icons/material-symbols/sensors-rounded';
import IWeekend from '~icons/material-symbols/weekend-rounded';
import ILiving from '~icons/material-symbols/living-rounded';
import IBed from '~icons/material-symbols/bed-rounded';
import IBedroomParent from '~icons/material-symbols/bedroom-parent-rounded';
import IChildCare from '~icons/material-symbols/child-care-rounded';
import IDesk from '~icons/material-symbols/desk-rounded';
import IChair from '~icons/material-symbols/chair-rounded';
import IKitchen from '~icons/material-symbols/kitchen-rounded';
import IBathtub from '~icons/material-symbols/bathtub-rounded';
import IShower from '~icons/material-symbols/shower-rounded';
import IAcUnit from '~icons/material-symbols/ac-unit-rounded';
import IDoorFront from '~icons/material-symbols/door-front-rounded';
import IGarage from '~icons/material-symbols/garage-rounded';
import IHome from '~icons/material-symbols/home-rounded';
import ICottage from '~icons/material-symbols/cottage-rounded';
import IPark from '~icons/material-symbols/park-rounded';
import IYard from '~icons/material-symbols/yard-rounded';
import INestEcoLeaf from '~icons/material-symbols/nest-eco-leaf-rounded';
import IHumidity from '~icons/material-symbols/humidity-percentage-rounded';
import ICo2 from '~icons/material-symbols/co2-rounded';
import ISpeed from '~icons/material-symbols/speed-rounded';
import IDewPoint from '~icons/material-symbols/dew-point-rounded';
import IWaterDrop from '~icons/material-symbols/water-drop-rounded';
import IMoodGood from '~icons/material-symbols/sentiment-satisfied-rounded';
import IMoodNeutral from '~icons/material-symbols/sentiment-neutral-rounded';
import IMoodBad from '~icons/material-symbols/sentiment-dissatisfied-rounded';
import IBatteryAlert from '~icons/material-symbols/battery-alert-rounded';
import IBatteryFull from '~icons/material-symbols/battery-full-rounded';
import IBattery1 from '~icons/material-symbols/battery-1-bar-rounded';
import IBattery2 from '~icons/material-symbols/battery-2-bar-rounded';
import IBattery3 from '~icons/material-symbols/battery-3-bar-rounded';
import IBattery4 from '~icons/material-symbols/battery-4-bar-rounded';
import IBattery5 from '~icons/material-symbols/battery-5-bar-rounded';
import IBattery6 from '~icons/material-symbols/battery-6-bar-rounded';
import IWifi4 from '~icons/material-symbols/network-wifi-rounded';
import IWifi3 from '~icons/material-symbols/network-wifi-3-bar-rounded';
import IWifi2 from '~icons/material-symbols/network-wifi-2-bar-rounded';
import IWifi1 from '~icons/material-symbols/network-wifi-1-bar-rounded';
import ISignal3 from '~icons/material-symbols/signal-cellular-alt-rounded';
import ISignal2 from '~icons/material-symbols/signal-cellular-alt-2-bar-rounded';
import ISignal1 from '~icons/material-symbols/signal-cellular-alt-1-bar-rounded';
import ICloudOff from '~icons/material-symbols/cloud-off-rounded';
import IWarning from '~icons/material-symbols/warning-rounded';
import ICheckCircle from '~icons/material-symbols/check-circle-rounded';
import IHowToReg from '~icons/material-symbols/how-to-reg-rounded';
import IDashboard from '~icons/material-symbols/dashboard-rounded';
import IShowChart from '~icons/material-symbols/show-chart-rounded';
// smartphone には角丸の版がない
import ISmartphone from '~icons/material-symbols/smartphone';
import IDevices from '~icons/material-symbols/devices-rounded';
import IUpdate from '~icons/material-symbols/update-rounded';
import IArrowUpward from '~icons/material-symbols/arrow-upward-rounded';
import IArrowDownward from '~icons/material-symbols/arrow-downward-rounded';
import ICheck from '~icons/material-symbols/check-rounded';
import IClose from '~icons/material-symbols/close-rounded';
import IExpandLess from '~icons/material-symbols/expand-less-rounded';
import IExpandMore from '~icons/material-symbols/expand-more-rounded';
import IVisibility from '~icons/material-symbols/visibility-rounded';
import IVisibilityOff from '~icons/material-symbols/visibility-off-rounded';
import IThermometer from '~icons/material-symbols/device-thermostat-rounded';
import IRoom from '~icons/material-symbols/meeting-room-rounded';
import ISwapVert from '~icons/material-symbols/swap-vert-rounded';
import ISchedule from '~icons/material-symbols/schedule-rounded';
import ICalendar from '~icons/material-symbols/calendar-month-rounded';
import ISettings from '~icons/material-symbols/settings-rounded';
import IBlock from '~icons/material-symbols/block';
import IUndo from '~icons/material-symbols/undo-rounded';
import ICircle from '~icons/material-symbols/circle-outline';

import IContrast from '~icons/material-symbols/contrast-rounded';
import ILightMode from '~icons/material-symbols/light-mode-rounded';
import IDarkMode from '~icons/material-symbols/dark-mode-rounded';

import type { Component } from 'vue';
import type { DeviceIcon } from '../../shared/icons';

export const icons = {
  thermostat: IThermostat,
  sensors: ISensors,
  weekend: IWeekend,
  living: ILiving,
  bed: IBed,
  'bedroom-parent': IBedroomParent,
  'child-care': IChildCare,
  desk: IDesk,
  chair: IChair,
  kitchen: IKitchen,
  bathtub: IBathtub,
  shower: IShower,
  'ac-unit': IAcUnit,
  'door-front': IDoorFront,
  garage: IGarage,
  home: IHome,
  cottage: ICottage,
  park: IPark,
  yard: IYard,
  'nest-eco-leaf': INestEcoLeaf,
  humidity: IHumidity,
  co2: ICo2,
  speed: ISpeed,
  'dew-point': IDewPoint,
  'water-drop': IWaterDrop,
  'mood-good': IMoodGood,
  'mood-neutral': IMoodNeutral,
  'mood-bad': IMoodBad,
  'battery-alert': IBatteryAlert,
  'battery-full': IBatteryFull,
  'battery-1': IBattery1,
  'battery-2': IBattery2,
  'battery-3': IBattery3,
  'battery-4': IBattery4,
  'battery-5': IBattery5,
  'battery-6': IBattery6,
  'wifi-4': IWifi4,
  'wifi-3': IWifi3,
  'wifi-2': IWifi2,
  'wifi-1': IWifi1,
  'signal-3': ISignal3,
  'signal-2': ISignal2,
  'signal-1': ISignal1,
  'cloud-off': ICloudOff,
  warning: IWarning,
  'check-circle': ICheckCircle,
  'how-to-reg': IHowToReg,
  dashboard: IDashboard,
  'show-chart': IShowChart,
  smartphone: ISmartphone,
  devices: IDevices,
  update: IUpdate,
  'arrow-upward': IArrowUpward,
  'arrow-downward': IArrowDownward,
  check: ICheck,
  close: IClose,
  'expand-less': IExpandLess,
  'expand-more': IExpandMore,
  visibility: IVisibility,
  'visibility-off': IVisibilityOff,
  thermometer: IThermometer,
  room: IRoom,
  'swap-vert': ISwapVert,
  schedule: ISchedule,
  calendar: ICalendar,
  settings: ISettings,
  block: IBlock,
  undo: IUndo,
  circle: ICircle,
  contrast: IContrast,
  'light-mode': ILightMode,
  'dark-mode': IDarkMode,
} satisfies Record<string, Component>;

export type IconName = keyof typeof icons;

export function deviceIcon(icon: DeviceIcon | null, central: boolean): Component {
  return icons[icon ?? (central ? 'sensors' : 'thermostat')];
}

export function batteryIcon(percent: number): IconName {
  if (percent < 20) return 'battery-alert';
  if (percent >= 90) return 'battery-full';
  return `battery-${Math.min(6, Math.max(1, Math.round((percent / 100) * 7)))}` as IconName;
}

export function signalIcon(rssi: number, central: boolean): IconName {
  if (central) return rssi >= -60 ? 'wifi-4' : rssi >= -70 ? 'wifi-3' : rssi >= -80 ? 'wifi-2' : 'wifi-1';
  return rssi >= -75 ? 'signal-3' : rssi >= -85 ? 'signal-2' : 'signal-1';
}

// 不快指数の区分に合わせる。60 未満は「寒い」「肌寒い」
export function moodIcon(discomfort: number): IconName {
  if (discomfort < 60) return 'ac-unit';
  if (discomfort < 75) return 'mood-good';
  if (discomfort < 80) return 'mood-neutral';
  return 'mood-bad';
}
