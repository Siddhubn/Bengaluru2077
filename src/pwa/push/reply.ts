import type {SubscriptionChange} from './policy';
import {REMINDER_CAPACITY_CODE} from '../reminder-capacity';
export function subscriptionReply(result:SubscriptionChange){
 return result.capacity?{status:409,body:{active:false,error:'Ride reminder capacity reached',code:REMINDER_CAPACITY_CODE}}:
  {status:200,body:{active:result.active}};
}
