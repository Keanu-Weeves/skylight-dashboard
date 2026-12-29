// src/services/weatherService.js

// The name of the icon for a weather code
const iconFor = (code, isDay = 1) => {
  if (code === 0) return isDay ? 'sun' : 'moon';
  if (code >= 1 && code <= 2) return isDay ? 'partly' : 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  if (code >= 51 && code <= 82) return 'rain';
  return 'cloud';
};

// Open-Meteo sends times at home, such as 2026-12-29T07:26
const minutesOfDay = (time) => Number(time?.slice(11, 13)) * 60 + Number(time?.slice(14, 16));

export async function fetchLocalWeather(locationString) {
  try {
    const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(locationString)}&count=1`);
    const geoData = await geoRes.json();
    
    if (!geoData.results || geoData.results.length === 0) throw new Error("Location not found");
    const { latitude, longitude } = geoData.results[0];

    const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,weather_code,is_day&daily=sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min&hourly=temperature_2m,weather_code,is_day&temperature_unit=fahrenheit&timezone=auto`);
    const weatherData = await weatherRes.json();

    const current = weatherData.current;
    
    // Map the 7-day forecast and bundle hourly data inside it
    const forecastArray = weatherData.daily.time.map((time, index) => {
      // Open-Meteo gives 168 straight hours. slice them into 24-hour chunks per day.
      const startIdx = index * 24;
      const endIdx = startIdx + 24;
      
      const hourlyData = weatherData.hourly.time.slice(startIdx, endIdx).map((hTime, hIndex) => {
        return {
          time: new Date(hTime).toLocaleTimeString([], { hour: 'numeric' }),
          temp: `${Math.round(weatherData.hourly.temperature_2m[startIdx + hIndex])}°`,
          icon: iconFor(weatherData.hourly.weather_code[startIdx + hIndex], weatherData.hourly.is_day[startIdx + hIndex])
        };
      });

      return {
        day: new Date(time).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
        max: `${Math.round(weatherData.daily.temperature_2m_max[index])}°`,
        min: `${Math.round(weatherData.daily.temperature_2m_min[index])}°`,
        icon: iconFor(weatherData.daily.weather_code[index]),
        hourly: hourlyData
      };
    });

    return {
      temp: `${Math.round(current.temperature_2m)}°`,
      feelsLike: `${Math.round(current.apparent_temperature)}°`,
      condition: iconFor(current.weather_code, current.is_day),
      timeZone: weatherData.timezone,
      sun: {
        sunrise: minutesOfDay(weatherData.daily.sunrise[0]),
        sunset: minutesOfDay(weatherData.daily.sunset[0]),
        timeZone: weatherData.timezone,
      },
      forecast: forecastArray 
    };
  } catch (error) {
    console.error("Failed to fetch weather:", error);
    return { temp: '--°', condition: 'cloud', feelsLike: '--°', forecast: [] };
  }
}
