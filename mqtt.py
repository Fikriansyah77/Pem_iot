import paho.mqtt.client as mqtt
import json
import requests
import time
from datetime import datetime

MQTT_BROKER = "broker.hivemq.com"
MQTT_PORT = 1883
MQTT_TOPIC = "iot/sensor/data"
MQTT_TOPIC_CONTROL = "iot/control/relay"

BACKEND_URL = "http://localhost:3001/api/sensor/data"

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print(f"✅ Terhubung ke MQTT Broker: {MQTT_BROKER}")
        client.subscribe(MQTT_TOPIC)
        client.subscribe(MQTT_TOPIC_CONTROL)
        print(f"📡 Berlangganan topik:")
        print(f"   📊 {MQTT_TOPIC}")
        print(f"   🎛️  {MQTT_TOPIC_CONTROL}")
    else:
        print(f"❌ Gagal terhubung, kode error: {rc}")

def on_message(client, userdata, msg):
    try:
        payload = msg.payload.decode()
        timestamp = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        
        print(f"\n{'='*60}")
        print(f"📨 PESAN DITERIMA - {timestamp}")
        print(f"{'='*60}")
        print(f"📌 Topik: {msg.topic}")
        print(f"📦 Data: {payload}")
        
        if msg.topic == MQTT_TOPIC:
            data = json.loads(payload)

            normalized_data = {}
            
            if 'temperature' in data:
                normalized_data['suhu'] = data['temperature']
            elif 'suhu' in data:
                normalized_data['suhu'] = data['suhu']
            
            if 'humidity' in data:
                normalized_data['humidity'] = data['humidity']
            
            if 'lux' in data:
                normalized_data['lux'] = data['lux']
            elif 'light' in data:
                normalized_data['lux'] = data['light']
            
            if 'suhu' in normalized_data and 'humidity' in normalized_data and 'lux' in normalized_data:
                print(f"\n🔄 Mengirim data ke backend...")
                response = requests.post(BACKEND_URL, json=normalized_data)
                
                if response.status_code == 200:
                    response_data = response.json()
                    print(f"✅ Data berhasil disimpan ke database!")
                    print(f"   🆔 ID: {response_data.get('id')}")
                    print(f"   🌡️  Suhu: {normalized_data['suhu']}°C")
                    print(f"   💧 Kelembaban: {normalized_data['humidity']}%")
                    print(f"   💡 Cahaya: {normalized_data['lux']} lux")
                    print(f"   ⏰ Waktu: {timestamp}")
                else:
                    print(f"❌ Gagal menyimpan data: Status {response.status_code}")
                    print(f"   Pesan error: {response.text}")
            else:
                print(f"⚠️  Format data tidak valid!")
                print(f"   Dibutuhkan: suhu/temperature, humidity, lux/light")
                print(f"   Diterima: {list(data.keys())}")
        
        elif msg.topic == MQTT_TOPIC_CONTROL:
            control_data = json.loads(payload)
            print(f"\n🎛️  PERINTAH KONTROL DITERIMA")
            print(f"   Data: {control_data}")
            
    except json.JSONDecodeError:
        print(f"❌ Format JSON tidak valid: {payload}")
    except requests.RequestException as e:
        print(f"❌ Error koneksi backend: {e}")
    except Exception as e:
        print(f"❌ Error memproses pesan: {e}")

def on_disconnect(client, userdata, rc):
    if rc != 0:
        print(f"⚠️  Koneksi terputus. Mencoba menyambung kembali...")
        time.sleep(5)

client = mqtt.Client(client_id="mqtt_bridge_python")
client.on_connect = on_connect
client.on_message = on_message
client.on_disconnect = on_disconnect

def publish_control(relay_state):
    control_msg = {
        "relay": relay_state,
        "timestamp": datetime.now().isoformat()
    }
    client.publish(MQTT_TOPIC_CONTROL, json.dumps(control_msg))
    state_text = "MENYALA 🔴" if relay_state else "MATI ⚪"
    print(f"\n🎛️  MENGIRIM PERINTAH KONTROL")
    print(f"   Relay: {state_text}")
    print(f"   Waktu: {datetime.now().strftime('%H:%M:%S')}")

def main():
    try:
        print("")
        print("="*60)
        print("           🚀 MQTT BRIDGE SERVICE")
        print("="*60)
        print(f"📍 MQTT Broker: {MQTT_BROKER}:{MQTT_PORT}")
        print(f"🌐 Backend API: {BACKEND_URL}")
        print(f"👂 Mendengarkan topik: {MQTT_TOPIC}")
        print("="*60)
        
        client.connect(MQTT_BROKER, MQTT_PORT, 60)
        
        client.loop_start()

        print("\n🎮 KONTROL RELAY")
        print("-" * 30)
        
        while True:
            print("\nPilih perintah:")
            print("  🔴 'on'   - Nyalakan relay")
            print("  ⚪ 'off'  - Matikan relay") 
            print("  ❌ 'exit' - Keluar program")
            
            command = input("\n➡️  Masukkan perintah: ").strip().lower()
            
            if command == 'on':
                publish_control(True)
            elif command == 'off':
                publish_control(False)
            elif command == 'exit':
                print("\n👋 Keluar dari program...")
                break
            else:
                print("❌ Perintah tidak dikenali! Gunakan 'on', 'off', atau 'exit'")

    except KeyboardInterrupt:
        print("\n\n🛑 Menghentikan MQTT Bridge...")
        client.loop_stop()
        client.disconnect()
        print("✅ Terputus dari MQTT Broker")
        
    except Exception as e:
        print(f"❌ Error: {e}")
        client.loop_stop()
        client.disconnect()

if __name__ == "__main__":
    main()