const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');

const server = http.createServer((req, res) => {
  if (req.url === '/') {
    fs.readFile('index.html', (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('INDEX.html not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(data);
    });
  }
});

const wss = new WebSocket.Server({ server });

// Store rooms: { roomId: { players: Map, name: string } }
const rooms = new Map();
// Store which room each player is in: { playerId: roomId }
const playerRooms = new Map();
// Store WebSocket connection for each player: { playerId: ws }
const playerConnections = new Map();

let nextPlayerId = 1;

wss.on('connection', (ws) => {
  const playerId = nextPlayerId++;
  playerConnections.set(playerId, ws);
  
  console.log(`Player ${playerId} connected. Waiting for room selection...`);
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'createRoom') {
        const roomId = generateRoomId();
        
        // Create new room
        rooms.set(roomId, {
          name: data.roomName || `Room ${roomId}`,
          players: new Map()
        });
        
        // Add player to room
        joinRoom(playerId, roomId, ws);
        
        console.log(`Player ${playerId} created room: ${roomId}`);
        
      } else if (data.type === 'joinRoom') {
        const roomId = data.roomId.toUpperCase();
        
        if (!rooms.has(roomId)) {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Room not found'
          }));
          return;
        }
        
        // Add player to room
        joinRoom(playerId, roomId, ws);
        
        console.log(`Player ${playerId} joined room: ${roomId}`);
        
      } else if (data.type === 'move') {
        const roomId = playerRooms.get(playerId);
        if (!roomId) return;
        
        const room = rooms.get(roomId);
        if (!room) return;
        
        const player = room.players.get(playerId);
        if (player) {
          player.x = data.x;
          player.y = data.y;
          
          // Broadcast to players in the same room only
          broadcastToRoom(roomId, {
            type: 'playerMoved',
            playerId: playerId,
            x: data.x,
            y: data.y
          }, playerId);
        }
      } else if (data.type === 'leaveRoom') {
        leaveRoom(playerId);
      }
    } catch (err) {
      console.error('Error parsing message:', err);
    }
  });
  
  ws.on('close', () => {
    leaveRoom(playerId);
    playerConnections.delete(playerId);
    console.log(`Player ${playerId} disconnected.`);
  });
});

function joinRoom(playerId, roomId, ws) {
  // Remove from previous room if any
  leaveRoom(playerId);
  
  const room = rooms.get(roomId);
  if (!room) return;
  
  // Create player data
  const player = {
    id: playerId,
    x: Math.random() * 700 + 50,
    y: Math.random() * 500 + 50,
    color: `hsl(${Math.random() * 360}, 70%, 60%)`
  };
  
  room.players.set(playerId, player);
  playerRooms.set(playerId, roomId);
  
  // Send room info to the player
  ws.send(JSON.stringify({
    type: 'roomJoined',
    roomId: roomId,
    roomName: room.name,
    playerId: playerId,
    players: Array.from(room.players.values())
  }));
  
  // Notify other players in the room
  broadcastToRoom(roomId, {
    type: 'playerJoined',
    player: player
  }, playerId);
  
  console.log(`Room ${roomId} now has ${room.players.size} player(s)`);
}

function leaveRoom(playerId) {
  const roomId = playerRooms.get(playerId);
  if (!roomId) return;
  
  const room = rooms.get(roomId);
  if (room) {
    room.players.delete(playerId);
    
    // Notify other players
    broadcastToRoom(roomId, {
      type: 'playerLeft',
      playerId: playerId
    });
    
    // Delete empty rooms
    if (room.players.size === 0) {
      rooms.delete(roomId);
      console.log(`Room ${roomId} deleted (empty)`);
    } else {
      console.log(`Room ${roomId} now has ${room.players.size} player(s)`);
    }
  }
  
  playerRooms.delete(playerId);
}

function broadcastToRoom(roomId, data, excludePlayerId = null) {
  const room = rooms.get(roomId);
  if (!room) return;
  
  const message = JSON.stringify(data);
  
  room.players.forEach((player, id) => {
    if (id !== excludePlayerId) {
      const ws = playerConnections.get(id);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(message);
      }
    }
  });
}

function generateRoomId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = '';
  for (let i = 0; i < 4; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Check if room already exists
  if (rooms.has(id)) {
    return generateRoomId();
  }
  return id;
}

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('Players can create and join rooms!');
});