/**
 * Tree-shaken ApexCharts (react-apexcharts/core, apexcharts ≥5.10.1): only the chart types and
 * features the Dashboard uses are registered. Loaded lazily from ApexChart.tsx.
 */
import Chart from 'react-apexcharts/core'
import 'apexcharts/line'
import 'apexcharts/area'
import 'apexcharts/bar'
import 'apexcharts/donut'
import 'apexcharts/features/legend'

export default Chart
