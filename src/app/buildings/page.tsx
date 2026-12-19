import type {Metadata} from 'next';
import BuildingsScreen from './screen';
import './buildings.css';
export const metadata:Metadata={title:'Bengaluru Buildings',description:'Inspect mapped buildings in Bengaluru and see which heights are tagged or estimated.'};
export default function BuildingsPage(){return <BuildingsScreen/>;}
