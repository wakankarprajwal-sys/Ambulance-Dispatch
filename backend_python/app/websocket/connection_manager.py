import json
from typing import Dict, List, Any
from fastapi import WebSocket

class WebSocketConnectionManager:
    """
    Real-time WebSocket hub for dispatch events, driver GPS sync, and emergency updates.
    """
    def __init__(self):
        # Channel -> List[WebSocket]
        self.active_connections: Dict[str, List[WebSocket]] = {
            "dispatcher": [],
            "drivers": [],
            "emergencies": []
        }

    async def connect(self, websocket: WebSocket, channel: str = "dispatcher"):
        await websocket.accept()
        if channel not in self.active_connections:
            self.active_connections[channel] = []
        self.active_connections[channel].append(websocket)

    def disconnect(self, websocket: WebSocket, channel: str = "dispatcher"):
        if channel in self.active_connections and websocket in self.active_connections[channel]:
            self.active_connections[channel].remove(websocket)

    async def broadcast(self, message: Dict[str, Any], channel: str = "dispatcher"):
        if channel in self.active_connections:
            dead_sockets = []
            for connection in self.active_connections[channel]:
                try:
                    await connection.send_text(json.dumps(message))
                except Exception:
                    dead_sockets.append(connection)
            for dead in dead_sockets:
                self.disconnect(dead, channel)

ws_manager = WebSocketConnectionManager()
