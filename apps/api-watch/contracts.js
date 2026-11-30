// Which fields of each outside API our code actually reads.
// Field format: "path": "type". Use "a.b" for nested keys and "a[]" for "every item of array a".
// Types: number, string, boolean, array, object, null. Combine with "|" (e.g. "number|null").
// A leading "?" marks a field as optional: if it disappears we warn instead of failing.
(function (root) {
  "use strict";

  var POLLEN = ["alder", "birch", "grass", "mugwort", "olive", "ragweed"];

  var CONTRACTS = [
    {
      id: "open-meteo-forecast",
      name: "Open-Meteo Forecast",
      docs: "https://open-meteo.com/en/docs",
      url: "https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41" +
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,uv_index,is_day,weather_code,wind_speed_10m" +
        "&hourly=temperature_2m,apparent_temperature,uv_index,is_day,weather_code,precipitation_probability" +
        "&timezone=auto&forecast_days=1",
      usedBy: ["apps/climate/app.js"],
      fields: {
        "current": "object",
        "current.time": "string",
        "current.temperature_2m": "number",
        "current.apparent_temperature": "number",
        "current.relative_humidity_2m": "number",
        "current.uv_index": "number|null",
        "current.is_day": "number",
        "current.weather_code": "number",
        "current.wind_speed_10m": "number",
        "hourly": "object",
        "hourly.time": "array",
        "hourly.temperature_2m": "array",
        "hourly.apparent_temperature": "array",
        "hourly.uv_index": "array",
        "hourly.is_day": "array",
        "hourly.weather_code": "array",
        "hourly.precipitation_probability": "array"
      }
    },
    {
      id: "open-meteo-air",
      name: "Open-Meteo Air Quality",
      docs: "https://open-meteo.com/en/docs/air-quality-api",
      url: "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=52.52&longitude=13.41" +
        "&current=us_aqi,pm2_5,pm10," + POLLEN.map(function (p) { return p + "_pollen"; }).join(",") +
        "&hourly=us_aqi,pm2_5&timezone=auto&forecast_days=1",
      usedBy: ["apps/climate/app.js"],
      fields: (function () {
        var f = {
          "current": "object",
          "current.time": "string",
          "current.us_aqi": "number|null",
          "current.pm2_5": "number|null",
          "current.pm10": "number|null",
          "hourly": "object",
          "hourly.time": "array",
          "hourly.us_aqi": "array",
          "hourly.pm2_5": "array"
        };
        // Pollen is only reported for Europe and is often null out of season.
        POLLEN.forEach(function (p) { f["current." + p + "_pollen"] = "?number|null"; });
        return f;
      })()
    },
    {
      id: "open-meteo-geocoding",
      name: "Open-Meteo Geocoding",
      docs: "https://open-meteo.com/en/docs/geocoding-api",
      url: "https://geocoding-api.open-meteo.com/v1/search?count=3&language=en&format=json&name=Berlin",
      usedBy: ["apps/climate/app.js"],
      fields: {
        "results": "array",
        "results[].name": "string",
        "results[].latitude": "number",
        "results[].longitude": "number",
        "results[].country": "?string",
        "results[].admin1": "?string"
      }
    },
    {
      id: "usgs-earthquakes",
      name: "USGS Earthquakes",
      docs: "https://earthquake.usgs.gov/fdsnws/event/1/",
      url: "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&minmagnitude=4&limit=20",
      usedBy: ["apps/climate/app.js"],
      fields: {
        "features": "array",
        "features[].geometry.coordinates": "array",
        "features[].properties.mag": "number|null",
        "features[].properties.place": "string|null",
        "features[].properties.time": "number",
        "features[].properties.url": "string"
      }
    },
    {
      id: "arbeitnow",
      name: "Arbeitnow Job Board",
      docs: "https://www.arbeitnow.com/blog/job-board-api",
      url: "https://www.arbeitnow.com/api/job-board-api?page=1",
      usedBy: ["apps/jobs/fit.js"],
      fields: {
        "data": "array",
        "data[].slug": "string",
        "data[].title": "string",
        "data[].company_name": "string",
        "data[].location": "?string",
        "data[].remote": "boolean",
        "data[].tags": "array",
        "data[].job_types": "?array",
        "data[].description": "string",
        "data[].url": "string",
        "data[].created_at": "number"
      }
    },
    {
      id: "remoteok",
      name: "Remote OK",
      docs: "https://remoteok.com/api",
      url: "https://remoteok.com/api",
      usedBy: ["apps/jobs/fit.js"],
      fields: {
        "": "array",
        "[].id": "string|number",
        "[].position": "string",
        "[].company": "string",
        "[].location": "?string",
        "[].tags": "array",
        "[].description": "string",
        "[].url": "string",
        "[].apply_url": "?string",
        "[].epoch": "number",
        "[].date": "?string",
        "[].salary_min": "?number",
        "[].salary_max": "?number"
      }
    }
  ];

  if (typeof module !== "undefined" && module.exports) module.exports = CONTRACTS;
  else root.API_CONTRACTS = CONTRACTS;
})(this);
