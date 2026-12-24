'use strict';

var _createClass = function() {
  function defineProperties(target, props) {
    for (var i = 0; i < props.length; i++) {
      var descriptor = props[i];
      descriptor.enumerable = descriptor.enumerable || false;
      descriptor.configurable = true;
      if ("value" in descriptor) descriptor.writable = true;
      Object.defineProperty(target, descriptor.key, descriptor);
    }
  } return function(Constructor, protoProps, staticProps) {
    if (protoProps) defineProperties(Constructor.prototype, protoProps);
    if (staticProps) defineProperties(Constructor, staticProps);
    return Constructor;
  };
}();

function _classCallCheck(instance, Constructor) {
  if (!(instance instanceof Constructor)) {
    throw new TypeError("Cannot call a class as a function");
  }
}

// Monitors this close together share a pin on the map
const MAP_PIN_GROUP_METRES = 10;

// The popup is set as HTML by Leaflet, so every value from the API is escaped.
function mapPopupEscape(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;'})[c]);
}

function mapPopupHtml(thisUrl, id, name, res, fps, url_to_zms, events) {
  const mid = encodeURIComponent(id);
  return '<a href="'+mapPopupEscape(thisUrl)+'?view=watch&mid='+mid+'">'+mapPopupEscape(name)+'</a><br>Resolution: '+mapPopupEscape(res)+
      '<br>FPS: '+mapPopupEscape(fps)+'<br><a href="?view=watch&mid='+mid+'"><img width="400" style="width: 200px;" src="'+mapPopupEscape(url_to_zms)+
      '"/></a><br/>Events: '+mapPopupEscape(events);
}

var ZMMap = function() {
  function ZMMap(json) {
    _classCallCheck(this, ZMMap);

    for (var k in json) {
      this[k] = json[k];
    }

    this.map = L.map('map-template', {
      center: L.latLng(44.30597010, -80.39925430),
      zoom: 4
    });

    L.tileLayer(ZM_OPT_GEOLOCATION_TILE_PROVIDER, {
      attribution: 'Map data &copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors, <a href="https://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA</a>, Imagery © <a href="https://www.mapbox.com/">Mapbox</a>',
      maxZoom: 18,
      id: 'mapbox/streets-v11',
      tileSize: 512,
      zoomOffset: -1,
      accessToken: ZM_OPT_GEOLOCATION_ACCESS_TOKEN,
      detectRetina: true
    }).addTo(this.map);
    this.map.invalidateSize();

    this.iconoDesconectada = L.icon({
      iconUrl: 'skins/classic/graphics/icon-disconnected.png',
      iconSize: [25, 41], // size of the icon
      iconAnchor: [13, 41], // point of the icon which will correspond to marker's location
    });

    this.iconoConectada = L.icon({
      iconUrl: 'skins/classic/graphics/icon-connected.png',
      iconSize: [25, 41], // size of the icon
      iconAnchor: [13, 41], // point of the icon which will correspond to marker's location
    });

    this.iconoError = L.icon({
      iconUrl: 'skins/classic/graphics/icon-error.png',
      iconSize: [25, 41], // size of the icon
      iconAnchor: [13, 41], // point of the icon which will correspond to marker's location
    });
  }

  _createClass(ZMMap, [
    {
      key: 'addMonitors',
      value: function addMonitors() {
        const server = new Server(Servers[serverId]);
        const get_monitors_promise = server.getFromApi('/monitors/index/Deleted:0.json');
        get_monitors_promise
            .then((response) => {
              return response.json();
            })
            .then((monitors) => {
              console.log(monitors);
              if (!monitors.monitors) return;

              let cant_connected = 0;
              let cant_disconnected = 0;
              let cant_error = 0;
              let total_cameras = 0;
              const div_connected = document.getElementById("progress-connected");
              const div_disconnected = document.getElementById("progress-disconnected");
              const div_error = document.getElementById("progress-error");

              const pins = [];
              const bounds = [];

              for (let i=0, len = monitors.monitors.length; i<len; i++) {
                const monitor = monitors.monitors[i].Monitor;
                if (!(monitor.Latitude && monitor.Longitude)) {
                  console.log("Monitor", monitor.Name, "Has no latitude or longitude");
                  continue;
                }
                const monitor_status = monitors["monitors"][i]["Monitor_Status"];
                const event_summary = monitors["monitors"][i]["Event_Summary"];
                const server = new Server(Servers[monitor.ServerId] || Servers[0]);

                const id = monitor["Id"];
                const fps = monitor_status["CaptureFPS"];
                const res = monitor["Width"]+"x"+monitor["Height"];
                const events = event_summary["TotalEvents"];

                const url_to_zms = zmAuth.appendTo(server.urlToZMS()+'?scale=60&mode=single&monitor='+id);
                const popup = mapPopupHtml(thisUrl, id, monitor.Name, res, fps, url_to_zms, events);
                let severity = 0;
                if (monitor_status.Status == 'Connected') {
                  cant_connected += 1;
                } else if (event_summary.TotalEvents > 0) {
                  severity = 1;
                  cant_disconnected += 1;
                } else {
                  severity = 2;
                  cant_error += 1;
                }
                total_cameras += 1;

                // Pins on top of each other can't be clicked, so monitors in one place share one
                const near = pins.find((pin) => mapDistance(
                    pin.latitude, pin.longitude, monitor.Latitude, monitor.Longitude) <= MAP_PIN_GROUP_METRES);
                if (near) {
                  near.popups.push(popup);
                  near.severity = Math.max(near.severity, severity);
                } else {
                  pins.push({
                    latitude: monitor.Latitude,
                    longitude: monitor.Longitude,
                    popups: [popup],
                    severity: severity
                  });
                }
              } // end foreach monitor

              // By severity: a shared pin shows its worst monitor
              const icons = [this.iconoConectada, this.iconoDesconectada, this.iconoError];
              for (const pin of pins) {
                // Not Leaflet's maxHeight: it measures the popup before the images have loaded
                const popup = pin.popups.length == 1 ? pin.popups[0] :
                  '<div style="max-height: 400px; overflow-y: auto;">'+pin.popups.join('<hr/>')+'</div>';
                L.marker([pin.latitude, pin.longitude], {icon: icons[pin.severity]})
                    .addTo(this.map).bindPopup(popup);
                bounds.push([pin.latitude, pin.longitude]);
              }
              if (bounds.length) this.map.fitBounds(bounds, {maxZoom: 12});
              const percent_connected = Number.parseFloat(total_cameras ? (cant_connected*100)/total_cameras : 0).toFixed(2);
              const percent_disconnected = Number.parseFloat(total_cameras ? (cant_disconnected*100)/total_cameras : 0).toFixed(2);
              const percent_error = Number.parseFloat(total_cameras ? (cant_error*100)/total_cameras : 0).toFixed(2);

              div_connected.style.width = percent_connected+"%";
              div_connected.innerHTML = percent_connected+"%";
              document.getElementById("progress-connected-title").style.width = percent_connected+"%";
              document.getElementById("progress-connected-title").innerHTML = 'Connected';

              div_disconnected.style.width = percent_disconnected+"%";
              div_disconnected.innerHTML = percent_disconnected+"%";
              document.getElementById("progress-disconnected-title").style.width = percent_disconnected+"%";
              document.getElementById("progress-disconnected-title").innerHTML = 'Disconnected';

              div_error.style.width = percent_error+"%";
              div_error.innerHTML = percent_error+"%";
              document.getElementById("progress-error-title").style.width = percent_error+"%";
              document.getElementById("progress-error-title").innerHTML = "ERROR";
            }); // end promise
      }
    } // end addMonitors
  ]);

  return ZMMap;
}();

// Metres between two points given in degrees (haversine formula)
function mapDistance(lat1, lon1, lat2, lon2) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const sinLat = Math.sin(radians(lat2 - lat1) / 2);
  const sinLon = Math.sin(radians(lon2 - lon1) / 2);
  const a = sinLat * sinLat + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * sinLon * sinLon;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
}
