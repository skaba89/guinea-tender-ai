/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {assessNotificationRetry} from './notification-delivery-policy';
test('notification retries respect provider delay and bounded attempts',()=>{expect(assessNotificationRetry(1,429,120).delaySeconds).toBe(120);expect(assessNotificationRetry(3,null).delaySeconds).toBe(120);expect(assessNotificationRetry(5,503).retry).toBe(false);expect(assessNotificationRetry(1,403).retry).toBe(false);expect(assessNotificationRetry(1,200).deliveryAuthorized).toBe(false)});
