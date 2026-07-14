import { useEffect } from 'react';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db, messaging } from '@/lib/firebase';
import { useAuth } from '@/lib/useAuth';

export const usePushNotifications = () => {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;

    const requestPermission = async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          const msg = await messaging();
          if (msg) {
            // Need the VAPID key from Firebase Console for web push.
            // Using a generic approach since VAPID isn't strictly required if default is provided in Firebase
            const token = await getToken(msg, {
               // vapidKey: 'YOUR_PUBLIC_VAPID_KEY_HERE' 
            });
            
            if (token) {
              console.log('FCM Token generated:', token);
              
              // Save token to user profile
              const userRef = doc(db, 'users', user.uid);
              await updateDoc(userRef, {
                fcmTokens: arrayUnion(token)
              });
            } else {
              console.log('No registration token available.');
            }

            // Handle foreground messages
            onMessage(msg, (payload) => {
              console.log('Message received in foreground:', payload);
              // Optional: show a toast or in-app notification here
              if (payload.notification) {
                 // For now, relies on the browser's native notification if you want, 
                 // or just custom UI toast in the dashboard.
              }
            });
          }
        }
      } catch (error) {
        console.error('An error occurred while retrieving token:', error);
      }
    };

    requestPermission();
  }, [user]);
};
