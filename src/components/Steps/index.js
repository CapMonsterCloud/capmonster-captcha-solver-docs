import React from 'react';
import styles from './styles.module.css';

/* Numbered steps joined by a line. Wrap an ordinary Markdown ordered list:
   <Steps>

   1. First
   2. Second

   </Steps> */
export default function Steps({ children }) {
  return <div className={styles.steps}>{children}</div>;
}
